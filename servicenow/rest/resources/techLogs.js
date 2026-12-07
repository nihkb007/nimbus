// Nimbus REST resource: GET /v1/tech/jobs/{jobId}/logs (Tech job logs). Signed-in technicians; the Nimbus technician API ACL and IntuneImagingProcessor check the role and the site.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('techLogs', request, response);
})(request, response);
