// Nimbus REST resource: POST /v1/tech/jobs/{jobId}/control (Tech job control). Signed-in technician (x_intune_imaging).
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('techControl', request, response);
})(request, response);
