'use strict'
importScripts('bundle.js?v=1.47.1')
onmessage=({data})=>postMessage(Bundle.solve(data))
