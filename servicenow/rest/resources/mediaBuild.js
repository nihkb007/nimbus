// Nimbus REST resource: POST /v1/media/build (Media build boot media). Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('mediaBuild', request, response);
})(request, response);
