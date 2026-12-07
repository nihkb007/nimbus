// Nimbus REST resource: POST /v1/job/{jobId}/logsas (Job log upload URL). Device, no ServiceNow sign-in: the contract's tokens are checked in IntuneImagingProcessor.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('logsas', request, response);
})(request, response);
