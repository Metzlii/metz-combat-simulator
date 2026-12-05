import{burnN as e}from"./zoneProbe.js?v=a5f512c4d6fa";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
