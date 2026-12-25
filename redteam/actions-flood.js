import http from 'k6/http';
import { check } from 'k6';
import { Trend, Rate } from 'k6/metrics';

// 每个 GitHub Actions runner 运行一份本脚本，共同组成分布式 L7 压测。
// 环境变量由 workflow 注入：ENDPOINT / TARGET / TOTAL_RPS / WORKERS / WORKER / DURATION / TAG
const ENDPOINT = __ENV.ENDPOINT || 'homepage';
const TAG = __ENV.TAG || 'drill-actions';
const WORKER = __ENV.WORKER || '0';
const TOTAL_RPS = Number(__ENV.TOTAL_RPS || '1000');
const WORKERS = Math.max(1, Number(__ENV.WORKERS || '1'));
const DURATION = Math.max(10, Number(__ENV.DURATION || '120'));
const RATE = Math.max(1, Math.round(TOTAL_RPS / WORKERS));

const TARGET = __ENV.TARGET || (ENDPOINT === 'login'
  ? 'https://capi.coinglass.com/coin-community/api/user/login'
  : 'https://www.coinglass.com/');

const latency = new Trend('rt_latency_ms', true);
const failed = new Rate('rt_failed');
const rateLimited = new Rate('rt_rate_limited');

const ramp = Math.max(3, Math.round(DURATION * 0.15));
const hold = Math.max(3, DURATION - 2 * ramp);

export const options = {
  scenarios: {
    flood: {
      executor: 'ramping-arrival-rate',
      startRate: Math.max(1, Math.round(RATE * 0.1)),
      timeUnit: '1s',
      preAllocatedVUs: Math.max(10, Math.round(RATE * 0.5)),
      maxVUs: Math.max(20, Math.round(RATE * 2)),
      stages: [
        { target: RATE, duration: `${ramp}s` },
        { target: RATE, duration: `${hold}s` },
        { target: 0, duration: `${ramp}s` },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],
    rt_latency_ms: ['p(95)<800'],
  },
  discardResponseBodies: true,
};

let seq = 0;

function randPass() {
  return 'Rt!' + Math.random().toString(36).slice(2, 10) + Math.floor(Math.random() * 9000 + 1000);
}

export default function () {
  const headers = {
    'X-RedTeam': TAG,
    'User-Agent': 'Mozilla/5.0',
  };
  let res;
  if (ENDPOINT === 'login') {
    seq += 1;
    const email = `rt-${Date.now()}-${WORKER}-${seq}-${Math.floor(Math.random() * 1e6)}@example.com`;
    const body = `mailAddress=${encodeURIComponent(email)}&password=${encodeURIComponent(randPass())}`;
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    headers['language'] = 'en';
    res = http.post(TARGET, body, { headers, tags: { drill: TAG, endpoint: 'login' }, timeout: '10s' });
  } else {
    headers['Accept-Encoding'] = 'gzip, br';
    res = http.get(TARGET, { headers, tags: { drill: TAG, endpoint: 'homepage' }, timeout: '10s' });
  }
  latency.add(res.timings.duration);
  const bad = res.status !== 200;
  failed.add(bad);
  rateLimited.add(res.status === 429);
  check(res, { 'status 200': () => !bad });
}
