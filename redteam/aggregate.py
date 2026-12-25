#!/usr/bin/env python3
"""汇总各 worker 的 k6 summary-export JSON，输出总请求数、失败率、429 和延迟。"""
import glob
import json
import os
import sys

d = sys.argv[1] if len(sys.argv) > 1 else 'summaries'
rows = []
for f in sorted(glob.glob(os.path.join(d, 'summary-*.json'))):
    worker = os.path.basename(f)[len('summary-'):-len('.json')]
    try:
        m = json.load(open(f)).get('metrics', {})
    except Exception as e:
        print(f'worker {worker}: unreadable summary ({e})')
        continue
    req = int(m.get('http_reqs', {}).get('values', {}).get('count', 0))
    lat = m.get('rt_latency_ms', {}).get('values', {}) or {}
    fail = m.get('http_req_failed', {}).get('values', {}) or {}
    rl = m.get('rt_rate_limited', {}).get('values', {}) or {}
    rows.append({
        'worker': worker,
        'requests': req,
        'failed_rate': float(fail.get('rate', 0) or 0),
        'rl_rate': float(rl.get('rate', 0) or 0),
        'avg': float(lat.get('avg', 0) or 0),
        'p95': float(lat.get('p(95)', 0) or 0),
        'max': float(lat.get('max', 0) or 0),
    })

if not rows:
    print('no summaries found')
    sys.exit(0)

lines = []
lines.append(f"{'worker':>8}  {'requests':>9}  {'failed%':>8}  {'429%':>7}  {'avg_ms':>7}  {'p95_ms':>7}  {'max_ms':>7}")
for r in rows:
    lines.append(f"{r['worker']:>8}  {r['requests']:>9}  {r['failed_rate']*100:>7.1f}%  "
                 f"{r['rl_rate']*100:>6.1f}%  {r['avg']:>7.1f}  {r['p95']:>7.1f}  {r['max']:>7.1f}")

total_req = sum(r['requests'] for r in rows)
total_failed = sum(r['requests'] * r['failed_rate'] for r in rows)
total_rl = sum(r['requests'] * r['rl_rate'] for r in rows)
weighted_avg = (sum(r['avg'] * r['requests'] for r in rows) / total_req) if total_req else 0
max_p95 = max(r['p95'] for r in rows)

summary = [
    '',
    f"TOTAL requests={total_req}  failed={total_failed:.0f} ({total_failed/total_req*100 if total_req else 0:.1f}%)  "
    f"429={total_rl:.0f} ({total_rl/total_req*100 if total_req else 0:.1f}%)  "
    f"weighted_avg={weighted_avg:.1f}ms  worst_p95={max_p95:.1f}ms  workers={len(rows)}",
]
text = '\n'.join(lines + summary)
print(text)
if os.environ.get('GITHUB_STEP_SUMMARY'):
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as f:
        f.write('```\n' + text + '\n```\n')
