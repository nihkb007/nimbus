// Nimbus REST resource: POST /v1/boot/menu/{code}/start (Boot menu start). Device, claim token, checked in IntuneImagingMenu.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('menuStart', request, response);
})(request, response);
