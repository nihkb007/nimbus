// Nimbus REST resource: POST /v1/media/server-key (trust a Nimbus Server's new link key). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('mediaServerKey', request, response);
})(request, response);
