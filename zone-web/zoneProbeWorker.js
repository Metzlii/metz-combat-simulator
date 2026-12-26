import{burnN as e}from"./zoneProbe.js?v=b5967b81f5e8";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
