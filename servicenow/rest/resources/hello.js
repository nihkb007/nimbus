// Nimbus REST resource: POST /v1/boot/hello (Boot hello). Device, no ServiceNow sign-in: the contract's tokens are checked in IntuneImagingProcessor.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('hello', request, response);
})(request, response);
