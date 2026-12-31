'use strict'
importScripts('bundle.js?v=1.40.0')
onmessage=({data})=>postMessage(Bundle.solve(data))
