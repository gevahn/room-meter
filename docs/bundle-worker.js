'use strict'
importScripts('bundle.js?v=1.45.0')
onmessage=({data})=>postMessage(Bundle.solve(data))
