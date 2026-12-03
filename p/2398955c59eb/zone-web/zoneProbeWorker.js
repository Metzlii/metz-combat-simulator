import{burnN as e}from"./zoneProbe.js?v=d7be0d42ac18";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
