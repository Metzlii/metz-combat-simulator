import{burnN as e}from"./zoneProbe.js?v=f13ad145c92e";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
