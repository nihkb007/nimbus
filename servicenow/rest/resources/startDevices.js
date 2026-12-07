// Nimbus REST resource: GET /v1/start/devices (Start find devices). Signed-in Nimbus Technician, checked in IntuneImagingStart.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('startDevices', request, response);
})(request, response);
