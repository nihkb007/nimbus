// Nimbus REST resource: GET /v1/tech/me (App me). Signed-in technician (x_intune_imaging), for the phone app.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('appMe', request, response);
})(request, response);
