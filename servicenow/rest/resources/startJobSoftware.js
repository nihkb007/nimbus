// Nimbus REST resource: POST /v1/start/jobs/{jobId}/software (Start change job software). Signed-in Nimbus Technician, checked in IntuneImagingStart.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('startJobSoftware', request, response);
})(request, response);
