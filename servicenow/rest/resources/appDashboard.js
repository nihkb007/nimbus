// Nimbus REST resource: GET /v1/tech/dashboard (App dashboard). Signed-in technician (x_intune_imaging), for the phone app.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('appDashboard', request, response);
})(request, response);
