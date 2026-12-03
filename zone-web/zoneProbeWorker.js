import{burnN as e}from"./zoneProbe.js?v=062d6bcbe8cb";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
