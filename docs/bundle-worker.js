'use strict'
importScripts('bundle.js?v=1.49.0')
onmessage=({data})=>postMessage(Bundle.solve(data))
