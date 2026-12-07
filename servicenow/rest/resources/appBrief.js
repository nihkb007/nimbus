// Nimbus REST resource: GET /v1/tech/jobs/{jobId}/brief (App job brief). Signed-in technician (x_intune_imaging), for the phone app.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('appBrief', request, response);
})(request, response);
