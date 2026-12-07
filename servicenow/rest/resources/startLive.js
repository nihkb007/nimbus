// Nimbus REST resource: GET /v1/start/live (Start live board). Signed-in Nimbus Technician, checked in IntuneImagingStart.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('startLive', request, response);
})(request, response);
