// Nimbus REST resource: GET /v1/media/diagnostics (the last report a Nimbus Server wrote). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('mediaDiagnosticsGet', request, response);
})(request, response);
