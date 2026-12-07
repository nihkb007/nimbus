// Nimbus REST resource: GET /v1/job/{jobId}/secret/{name} (Job secret). Device, no ServiceNow sign-in: the contract's tokens are checked in IntuneImagingProcessor.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('secret', request, response);
})(request, response);
