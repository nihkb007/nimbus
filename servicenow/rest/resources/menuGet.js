// Nimbus REST resource: GET /v1/boot/menu/{code} (Boot menu). Device, claim token, checked in IntuneImagingMenu.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('menuGet', request, response);
})(request, response);
