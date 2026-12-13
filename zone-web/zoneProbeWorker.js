import{burnN as e}from"./zoneProbe.js?v=a4b05234ee0a";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
