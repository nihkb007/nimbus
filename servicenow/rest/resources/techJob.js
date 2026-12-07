// Nimbus REST resource: GET /v1/tech/jobs/{jobId} (Tech job). Signed-in technician (x_intune_imaging).
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('techJob', request, response);
})(request, response);
