// Nimbus REST resource: POST /v1/job/{jobId}/event (Job event). Device, no ServiceNow sign-in: the contract's tokens are checked in IntuneImagingProcessor.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('event', request, response);
})(request, response);
