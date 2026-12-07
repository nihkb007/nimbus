// Nimbus REST resource: POST /v1/job/{jobId}/screen (Job screen). Device, no ServiceNow sign-in: the contract's tokens are checked in IntuneImagingProcessor.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('screen', request, response);
})(request, response);
