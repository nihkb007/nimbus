// Nimbus REST resource: GET /v1/start/options (Start options for a device). Signed-in Nimbus Technician, checked in IntuneImagingStart.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('startOptions', request, response);
})(request, response);
