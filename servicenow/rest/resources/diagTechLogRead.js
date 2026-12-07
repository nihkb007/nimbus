// Nimbus REST resource: GET /v1/tech/jobs/{jobId}/logs/{name} (Tech job log read: one log, scrubbed, at most the last 2 MB, for the phone app). Signed-in Nimbus Technician, checked in IntuneImagingDiagnostics.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('diagTechLogRead', request, response);
})(request, response);
