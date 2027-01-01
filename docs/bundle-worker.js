'use strict'
importScripts('bundle.js?v=1.48.0')
onmessage=({data})=>postMessage(Bundle.solve(data))
