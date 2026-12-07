// Nimbus REST resource: POST /v1/boot/pin/{code} (Boot PIN). Device, claim token, checked in IntuneImagingMenu.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('menuPin', request, response);
})(request, response);
