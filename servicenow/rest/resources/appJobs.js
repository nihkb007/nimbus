// Nimbus REST resource: GET /v1/tech/jobs (App my jobs). Signed-in technician (x_intune_imaging), for the phone app.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('appJobs', request, response);
})(request, response);
