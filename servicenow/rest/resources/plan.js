// Nimbus REST resource: GET /v1/job/{jobId}/plan (Job plan). Device, no ServiceNow sign-in: the contract's tokens are checked in IntuneImagingProcessor.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('plan', request, response);
})(request, response);
