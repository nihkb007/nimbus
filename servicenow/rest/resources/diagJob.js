// Nimbus REST resource: GET /v1/admin/jobs/{jobId}/diagnostics (job diagnostics: drivers, network and download, where the time went). Signed-in Nimbus Admin, checked in IntuneImagingDiagnostics.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('diagJob', request, response);
})(request, response);
