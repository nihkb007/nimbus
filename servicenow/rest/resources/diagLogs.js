// Nimbus REST resource: GET /v1/admin/jobs/{jobId}/logs (the job's log files in Azure, no links). Signed-in Nimbus Admin, checked in IntuneImagingDiagnostics.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('diagLogs', request, response);
})(request, response);
