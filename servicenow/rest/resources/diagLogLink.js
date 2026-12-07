// Nimbus REST resource: GET /v1/admin/jobs/{jobId}/logs/{name}/link (a read link for 15 minutes, saved as a file). Signed-in Nimbus Admin, checked in IntuneImagingDiagnostics.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('diagLogLink', request, response);
})(request, response);
