'use strict'
importScripts('bundle.js?v=1.47.0')
onmessage=({data})=>postMessage(Bundle.solve(data))
