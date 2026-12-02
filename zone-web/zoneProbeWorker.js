import{burnN as e}from"./zoneProbe.js?v=03b1f5a3e37e";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
