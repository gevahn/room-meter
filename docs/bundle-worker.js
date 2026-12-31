'use strict'
importScripts('bundle.js?v=1.44.0')
onmessage=({data})=>postMessage(Bundle.solve(data))
