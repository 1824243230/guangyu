// Guangyu JPEG writer. The worker supplies a strip of RGBA at a time. Send
// compressed blocks straight to Blob storage instead of growing a second frame.
#include <stddef.h>
#include <stdio.h>
#include <jpeglib.h>
#include <emscripten.h>

static struct jpeg_compress_struct encoder;
static struct jpeg_error_mgr errors;
static struct jpeg_destination_mgr output;
static JOCTET block[256*1024];
EM_JS(void, emit, (unsigned char* data, size_t size), {
  Module['writeChunk'](HEAPU8.subarray(data,data+size));
});
static void init(j_compress_ptr c) {
  c->dest->next_output_byte=block;
  c->dest->free_in_buffer=sizeof(block);
}
static boolean flush(j_compress_ptr c) {
  emit(block,sizeof(block));
  init(c);
  return TRUE;
}
static void finish(j_compress_ptr c) {
  emit(block,sizeof(block)-c->dest->free_in_buffer);
}
int begin_jpeg(unsigned width, unsigned height) {
  if (!width || !height || width>JPEG_MAX_DIMENSION || height>JPEG_MAX_DIMENSION) return 0;
  encoder.err=jpeg_std_error(&errors);
  jpeg_create_compress(&encoder);
  output.init_destination=init;
  output.empty_output_buffer=flush;
  output.term_destination=finish;
  encoder.dest=&output;
  encoder.image_width=width;
  encoder.image_height=height;
  encoder.input_components=3;
  encoder.in_color_space=JCS_RGB;
  jpeg_set_defaults(&encoder);
  jpeg_set_quality(&encoder,94,TRUE);
  encoder.comp_info[0].h_samp_factor=1;
  encoder.comp_info[0].v_samp_factor=1;
  jpeg_start_compress(&encoder,TRUE);
  return 1;
}
void write_rows(unsigned char* rgba, int count) {
  for (int row=0;row<count;row++) {
    unsigned char* rgb=rgba;
    for (unsigned x=0;x<encoder.image_width;x++) {
      rgb[x*3]=rgba[x*4];
      rgb[x*3+1]=rgba[x*4+1];
      rgb[x*3+2]=rgba[x*4+2];
    }
    jpeg_write_scanlines(&encoder,&rgb,1);
    rgba+=encoder.image_width*4;
  }
}
void end_jpeg(void) {
  jpeg_finish_compress(&encoder);
  jpeg_destroy_compress(&encoder);
}
