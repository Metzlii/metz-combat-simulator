import{burnN as e}from"./zoneProbe.js?v=632b9d3a04d8";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
