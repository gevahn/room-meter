'use strict'
importScripts('bundle.js?v=1.41.0')
onmessage=({data})=>postMessage(Bundle.solve(data))
