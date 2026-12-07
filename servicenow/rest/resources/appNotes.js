// Nimbus REST resource: GET /v1/tech/notifications (App notifications). Signed-in technician (x_intune_imaging), for the phone app.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('appNotes', request, response);
})(request, response);
