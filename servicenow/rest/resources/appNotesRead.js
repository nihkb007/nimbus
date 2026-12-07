// Nimbus REST resource: POST /v1/tech/notifications/read (App notifications read). Signed-in technician (x_intune_imaging), for the phone app.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('appNotesRead', request, response);
})(request, response);
