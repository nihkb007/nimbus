// Nimbus REST resource: GET /v1/start/software (Start software choices). Signed-in Nimbus Technician, checked in IntuneImagingStart.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('startSoftware', request, response);
})(request, response);
