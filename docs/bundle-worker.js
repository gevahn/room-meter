'use strict'
importScripts('bundle.js?v=1.43.0')
onmessage=({data})=>postMessage(Bundle.solve(data))
