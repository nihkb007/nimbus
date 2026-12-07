// Nimbus REST resource: GET /v1/job/{jobId}/domain-check (Job domain check). Device, no ServiceNow sign-in: the contract's tokens are checked in IntuneImagingProcessor.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('domainCheck', request, response);
})(request, response);
