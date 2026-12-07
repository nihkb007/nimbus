// Nimbus REST resource: POST /v1/media/diagnostics (ask a Nimbus Server for its read-only report). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('mediaDiagnostics', request, response);
})(request, response);
