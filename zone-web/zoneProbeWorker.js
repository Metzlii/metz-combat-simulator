import{burnN as e}from"./zoneProbe.js?v=25d8eca1c2b9";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
