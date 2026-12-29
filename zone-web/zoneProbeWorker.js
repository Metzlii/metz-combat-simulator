import{burnN as e}from"./zoneProbe.js?v=1d33962ec25e";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
