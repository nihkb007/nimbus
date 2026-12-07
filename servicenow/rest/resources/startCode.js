// Nimbus REST resource: GET /v1/start/code/{code} (Start device by code). Signed-in Nimbus Technician, checked in IntuneImagingStart.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('startCode', request, response);
})(request, response);
