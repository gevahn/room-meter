'use strict'
importScripts('bundle.js?v=1.42.1')
onmessage=({data})=>postMessage(Bundle.solve(data))
