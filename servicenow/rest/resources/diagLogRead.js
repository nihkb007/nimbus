// Nimbus REST resource: GET /v1/admin/jobs/{jobId}/logs/{name} (one log, scrubbed, at most the last 2 MB). Signed-in Nimbus Admin, checked in IntuneImagingDiagnostics.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('diagLogRead', request, response);
})(request, response);
